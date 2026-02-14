import Groq from 'groq-sdk';
import type { LLMConfig } from '../types/config';
import { logger } from '../utils/logger';
import { events } from '../utils/events';

export interface ChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export interface ChatCompletionOptions {
  messages: ChatMessage[];
  maxTokens?: number;
  temperature?: number;
  stream?: boolean;
  tools?: unknown[];
}

export interface ChatCompletionResult {
  content: string;
  tokensUsed: number;
  finishReason: string;
  model: string;
}

export interface StreamChunk {
  content: string;
  done: boolean;
}

export interface LLMProvider {
  complete(options: ChatCompletionOptions): Promise<ChatCompletionResult>;
  stream(options: ChatCompletionOptions, onChunk: (chunk: StreamChunk) => void): Promise<ChatCompletionResult>;
  getName(): string;
  getModels(): string[];
}

export class GroqProvider implements LLMProvider {
  private client: Groq;
  private model: string;
  private maxTokens: number;
  private temperature: number;
  private conversationId: string | null = null;

  constructor(config: LLMConfig) {
    this.client = new Groq({
      apiKey: config.api_key || process.env.GROQ_API_KEY,
    });
    this.model = config.model || 'moonshotai/kimi-k2-instruct-0905';
    this.maxTokens = config.max_tokens || 4096;
    this.temperature = config.temperature || 0.7;
  }

  setConversationId(id: string): void {
    this.conversationId = id;
  }

  async complete(options: ChatCompletionOptions): Promise<ChatCompletionResult> {
    const messages = options.messages;
    const startTime = Date.now();
    
    try {
      events.emit('llm:request', {
        conversationId: this.conversationId || 'unknown',
        prompt: messages.map(m => m.content).join('\n'),
      });

      const response = await this.client.chat.completions.create({
        model: this.model,
        messages: messages.map(m => ({
          role: m.role,
          content: m.content,
        })),
        max_tokens: options.maxTokens || this.maxTokens,
        temperature: options.temperature ?? this.temperature,
      });

      const content = response.choices[0]?.message?.content || '';
      const tokensUsed = response.usage?.total_tokens || 0;
      const finishReason = response.choices[0]?.finish_reason || 'stop';

      events.emit('llm:response', {
        conversationId: this.conversationId || 'unknown',
        response: content,
        tokens: tokensUsed,
      });

      logger.debug(`LLM completion: ${tokensUsed} tokens in ${Date.now() - startTime}ms`);

      return {
        content,
        tokensUsed,
        finishReason,
        model: this.model,
      };
    } catch (error) {
      events.emit('llm:error', {
        conversationId: this.conversationId || 'unknown',
        error: error instanceof Error ? error : new Error(String(error)),
      });
      throw error;
    }
  }

  async stream(
    options: ChatCompletionOptions,
    onChunk: (chunk: StreamChunk) => void
  ): Promise<ChatCompletionResult> {
    const messages = options.messages;
    const startTime = Date.now();
    let fullContent = '';
    let totalTokens = 0;

    try {
      events.emit('llm:request', {
        conversationId: this.conversationId || 'unknown',
        prompt: messages.map(m => m.content).join('\n'),
      });

      const stream = await this.client.chat.completions.create({
        model: this.model,
        messages: messages.map(m => ({
          role: m.role,
          content: m.content,
        })),
        max_tokens: options.maxTokens || this.maxTokens,
        temperature: options.temperature ?? this.temperature,
        stream: true,
      });

      for await (const chunk of stream) {
        const content = chunk.choices[0]?.delta?.content || '';
        if (content) {
          fullContent += content;
          onChunk({ content, done: false });
        }
      }

      onChunk({ content: '', done: true });

      totalTokens = Math.ceil(fullContent.length / 4);

      events.emit('llm:response', {
        conversationId: this.conversationId || 'unknown',
        response: fullContent,
        tokens: totalTokens,
      });

      logger.debug(`LLM stream: ${totalTokens} estimated tokens in ${Date.now() - startTime}ms`);

      return {
        content: fullContent,
        tokensUsed: totalTokens,
        finishReason: 'stop',
        model: this.model,
      };
    } catch (error) {
      events.emit('llm:error', {
        conversationId: this.conversationId || 'unknown',
        error: error instanceof Error ? error : new Error(String(error)),
      });
      throw error;
    }
  }

  getName(): string {
    return 'groq';
  }

  getModels(): string[] {
    return [
      'llama-3.3-70b-versatile',
      'llama-3.3-70b-specdec',
      'llama-3.1-8b-instant',
      'llama-3.2-1b-preview',
      'llama-3.2-3b-preview',
      'llama-3.2-11b-vision-preview',
      'llama-3.2-90b-vision-preview',
      'mixtral-8x7b-32768',
      'gemma2-9b-it',
    ];
  }
}

export class OpenAICompatibleProvider implements LLMProvider {
  private baseUrl: string;
  private apiKey: string | undefined;
  private model: string;
  private maxTokens: number;
  private temperature: number;
  private providerName: string;
  private conversationId: string | null = null;

  constructor(config: LLMConfig, providerName: string = 'openai-compatible') {
    this.baseUrl = config.base_url || 'https://api.openai.com/v1';
    this.apiKey = config.api_key;
    this.model = config.model || 'gpt-4';
    this.maxTokens = config.max_tokens || 4096;
    this.temperature = config.temperature || 0.7;
    this.providerName = providerName;
  }

  setConversationId(id: string): void {
    this.conversationId = id;
  }

  private async makeRequest(
    endpoint: string,
    body: Record<string, unknown>
  ): Promise<Response> {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    
    if (this.apiKey) {
      headers['Authorization'] = `Bearer ${this.apiKey}`;
    }

    const response = await fetch(`${this.baseUrl}${endpoint}`, {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
    });

    if (!response.ok) {
      const error = await response.text();
      throw new Error(`API error: ${response.status} - ${error}`);
    }

    return response;
  }

  async complete(options: ChatCompletionOptions): Promise<ChatCompletionResult> {
    const response = await this.makeRequest('/chat/completions', {
      model: this.model,
      messages: options.messages,
      max_tokens: options.maxTokens || this.maxTokens,
      temperature: options.temperature ?? this.temperature,
    });

    const data = await response.json() as {
      choices: Array<{ message: { content: string }; finish_reason: string }>;
      usage?: { total_tokens: number };
    };

    return {
      content: data.choices[0]?.message?.content || '',
      tokensUsed: data.usage?.total_tokens || 0,
      finishReason: data.choices[0]?.finish_reason || 'stop',
      model: this.model,
    };
  }

  async stream(
    options: ChatCompletionOptions,
    onChunk: (chunk: StreamChunk) => void
  ): Promise<ChatCompletionResult> {
    const response = await this.makeRequest('/chat/completions', {
      model: this.model,
      messages: options.messages,
      max_tokens: options.maxTokens || this.maxTokens,
      temperature: options.temperature ?? this.temperature,
      stream: true,
    });

    const reader = response.body?.getReader();
    if (!reader) {
      throw new Error('Failed to get stream reader');
    }

    const decoder = new TextDecoder();
    let fullContent = '';

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;

      const chunk = decoder.decode(value);
      const lines = chunk.split('\n');

      for (const line of lines) {
        if (line.startsWith('data: ')) {
          const data = line.slice(6);
          if (data === '[DONE]') continue;

          try {
            const parsed = JSON.parse(data) as {
              choices: Array<{ delta: { content?: string } }>;
            };
            const content = parsed.choices[0]?.delta?.content || '';
            if (content) {
              fullContent += content;
              onChunk({ content, done: false });
            }
          } catch {
            // Skip invalid JSON
          }
        }
      }
    }

    onChunk({ content: '', done: true });

    return {
      content: fullContent,
      tokensUsed: Math.ceil(fullContent.length / 4),
      finishReason: 'stop',
      model: this.model,
    };
  }

  getName(): string {
    return this.providerName;
  }

  getModels(): string[] {
    return [this.model];
  }
}

export class OllamaProvider implements LLMProvider {
  private baseUrl: string;
  private model: string;
  private maxTokens: number;
  private temperature: number;

  constructor(config: LLMConfig) {
    this.baseUrl = config.base_url || 'http://localhost:11434';
    this.model = config.model || 'llama3.2';
    this.maxTokens = config.max_tokens || 4096;
    this.temperature = config.temperature || 0.7;
  }

  async complete(options: ChatCompletionOptions): Promise<ChatCompletionResult> {
    const response = await fetch(`${this.baseUrl}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: this.model,
        messages: options.messages,
        stream: false,
        options: {
          num_predict: options.maxTokens || this.maxTokens,
          temperature: options.temperature ?? this.temperature,
        },
      }),
    });

    const data = await response.json() as {
      message: { content: string };
      eval_count?: number;
      prompt_eval_count?: number;
    };

    return {
      content: data.message?.content || '',
      tokensUsed: (data.eval_count || 0) + (data.prompt_eval_count || 0),
      finishReason: 'stop',
      model: this.model,
    };
  }

  async stream(
    options: ChatCompletionOptions,
    onChunk: (chunk: StreamChunk) => void
  ): Promise<ChatCompletionResult> {
    const response = await fetch(`${this.baseUrl}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: this.model,
        messages: options.messages,
        stream: true,
        options: {
          num_predict: options.maxTokens || this.maxTokens,
          temperature: options.temperature ?? this.temperature,
        },
      }),
    });

    const reader = response.body?.getReader();
    if (!reader) {
      throw new Error('Failed to get stream reader');
    }

    const decoder = new TextDecoder();
    let fullContent = '';
    let totalTokens = 0;

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;

      const chunk = decoder.decode(value);
      const lines = chunk.split('\n').filter(Boolean);

      for (const line of lines) {
        try {
          const data = JSON.parse(line) as {
            message?: { content: string };
            done?: boolean;
            eval_count?: number;
            prompt_eval_count?: number;
          };
          
          const content = data.message?.content || '';
          if (content) {
            fullContent += content;
            onChunk({ content, done: false });
          }
          
          if (data.done) {
            totalTokens = (data.eval_count || 0) + (data.prompt_eval_count || 0);
          }
        } catch {
          // Skip invalid JSON
        }
      }
    }

    onChunk({ content: '', done: true });

    return {
      content: fullContent,
      tokensUsed: totalTokens,
      finishReason: 'stop',
      model: this.model,
    };
  }

  getName(): string {
    return 'ollama';
  }

  getModels(): string[] {
    return ['llama3.2', 'llama3.1', 'mistral', 'codellama', 'phi3', 'gemma2'];
  }
}
